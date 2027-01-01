import type { Lyric } from "@braccato/parsers";
import { drawScene } from "./drawScene";
import { EdgeFog } from "./edgeFog";
import { LineBitmaps } from "./lineBitmaps";
import { LineFocus } from "./lineFocus";
import { LiveLayer } from "./liveLayer";
import { FrameLoop, type FrameDemand } from "./frameLoop";
import { LyricsScene } from "./lyricsScene";
import { ScrollFollower } from "./scrollFollow";
import { ScrollMotion } from "./scrollMotion";

export interface LyricsClock {
  timeMs: () => number;
  playing: () => boolean;
}

export type EdgesListener = (atTop: boolean, atBottom: boolean) => void;
export type FooterPositionListener = (
  y: number,
  left: number,
  visible: boolean,
) => void;

const FOOTER_GAP_PX = 40;
const FOOTER_HEIGHT_PX = 34;
/** room kept under the footer so the last lyric line never touches it */
const FOOTER_CLEARANCE_PX = 24;
/** total space the footer needs below the lyric block */
const FOOTER_RESERVE_PX =
  FOOTER_GAP_PX + FOOTER_HEIGHT_PX + FOOTER_CLEARANCE_PX;
const FOOTER_VISIBLE_ABOVE_PX = -80;
const FOOTER_MARGIN_BELOW_PX = 40;

function context2d(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const found = canvas.getContext("2d");
  if (found === null) throw new Error("2d canvas is not available");
  return found;
}

function scaledPixels(size: number, dpr: number): number {
  return Math.max(1, Math.round(size * dpr));
}

/** frame demand once nothing moves on its own: idle while paused, poll while lyrics play */
function settledDemand(playing: boolean, animating: boolean): FrameDemand {
  if (!playing) return "idle";
  return animating ? "animate" : "poll";
}

export class LyricsCanvasRenderer {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly scene: LyricsScene;
  private readonly motion = new ScrollMotion();
  private readonly follower = new ScrollFollower();
  private readonly fog = new EdgeFog();
  private readonly bitmaps = new LineBitmaps();
  private readonly focus = new LineFocus();
  private readonly loop: FrameLoop;
  private readonly live: LiveLayer;
  private dpr = 1;
  private following = true;
  private pinnedTop = false;
  private calm = false;
  private signature = "";

  constructor(
    private readonly canvas: HTMLCanvasElement,
    liveCanvas: HTMLCanvasElement,
    private readonly clock: LyricsClock,
    private readonly onEdges: EdgesListener,
    private readonly onFooterPosition?: FooterPositionListener,
  ) {
    const ctx = context2d(canvas);
    this.ctx = ctx;
    this.live = new LiveLayer(liveCanvas);
    this.loop = new FrameLoop(this.tick);
    this.scene = new LyricsScene(ctx, canvas, () => this.snap());
  }

  setLyrics(lyrics: Lyric[], romanizationEnabled = true) {
    this.scene.setLyrics(lyrics, romanizationEnabled);
    this.focus.reset();
    this.motion.jumpTo(0);
    this.snap();
  }

  resize(width: number, height: number, dpr: number) {
    this.dpr = dpr;
    this.canvas.width = scaledPixels(width, dpr);
    this.canvas.height = scaledPixels(height, dpr);
    this.scene.setSize(width, height);
    this.snap();
  }

  setFogEnabled(enabled: boolean) {
    this.fog.enabled = enabled;
    this.signature = "";
    this.loop.poke();
  }

  /** reduced motion or low quality: lyric lines jump to their place and switch look without animating */
  setCalmMode(calm: boolean) {
    this.calm = calm;
    this.focus.setCalm(calm);
    this.loop.poke();
  }

  setPinnedTop(pinned: boolean) {
    this.pinnedTop = pinned;
    this.restartFollowing();
  }

  follow() {
    this.following = true;
    this.restartFollowing();
  }

  wheel(deltaY: number) {
    this.following = false;
    this.motion.wheel(deltaY);
    this.loop.poke();
  }

  lineStartAt(y: number): number | null {
    const { scene, motion } = this;
    if (!scene.timed) return null;
    const index = scene.lineAt(y, motion.position);
    if (index === null) return null;
    return scene.lines[index].startMs;
  }

  invalidate() {
    this.loop.poke();
  }

  dispose() {
    this.loop.dispose();
    this.scene.dispose();
    this.bitmaps.clear();
  }

  private restartFollowing() {
    this.follower.reset();
    this.loop.poke();
  }

  private lyricTimeMs(): number {
    return this.clock.timeMs() + this.scene.shiftMs;
  }

  private followScroll(now: number | null) {
    const scene = this.scene;
    if (!scene.timed) return;
    this.follower.apply(
      this.motion,
      scene.layouts,
      this.lyricTimeMs(),
      scene.height,
      this.pinnedTop,
      this.calm ? null : now,
    );
  }

  private footerSpace(): number {
    return this.onFooterPosition ? FOOTER_RESERVE_PX : 0;
  }

  private snap() {
    this.signature = "";
    const scene = this.scene;
    const baseMax = scene.maxScroll();
    const wanted = scene.contentBottom() + this.footerSpace() - scene.height;
    this.motion.setMax(Math.max(baseMax, wanted));
    this.follower.reset();
    if (this.following) this.followScroll(null);
    this.loop.poke();
  }

  /** where the footer sits right now, riding the same glide as the last line */
  private reportFooter(now: number) {
    const report = this.onFooterPosition;
    if (!report) return;
    const bottom = this.scene.contentBottom();
    const lastLine = this.scene.layouts.length - 1;
    const glide = this.motion.offsetFor(lastLine, now);
    const y = bottom + FOOTER_GAP_PX - this.motion.position + glide;
    const inView =
      bottom > 0 &&
      y > FOOTER_VISIBLE_ABOVE_PX &&
      y < this.scene.height + FOOTER_MARGIN_BELOW_PX;
    report(y, this.scene.frame.left, inView);
  }

  private trackEdges(now: number) {
    const atTop = this.motion.atTop();
    const atBottom = this.motion.atBottom();
    if (this.fog.track(atTop, atBottom, now)) this.onEdges(atTop, atBottom);
  }

  private nextDemand(now: number): FrameDemand {
    const { animating, fading, signature } = drawScene(
      {
        ctx: this.ctx,
        scene: this.scene,
        motion: this.motion,
        fog: this.fog,
        bitmaps: this.bitmaps,
        focus: this.focus,
        dpr: this.dpr,
        now,
        timeMs: this.lyricTimeMs(),
      },
      this.signature,
      this.live,
    );
    this.signature = signature;
    const playing = this.clock.playing();
    const inMotion = this.motion.isMoving() || this.fog.isMoving(now);
    if (inMotion || fading) return "animate";
    // a focus hand-over keeps running even when the track is paused mid-way
    if (animating && !playing) return "animate";
    return settledDemand(playing, animating);
  }

  private readonly tick = (now: number, elapsedMs: number): FrameDemand => {
    if (this.following) this.followScroll(now);
    this.motion.step(now, elapsedMs);
    this.trackEdges(now);
    this.reportFooter(now);
    return this.nextDemand(now);
  };
}
