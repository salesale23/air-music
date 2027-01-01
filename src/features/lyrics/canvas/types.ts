// Shared model types for the canvas lyrics renderer.
export type LineAlign = "start" | "end" | "center";

export interface LyricToken {
  background: boolean;
  durationMs: number;
  space: boolean;
  startMs: number;
  text: string;
}

export interface LyricLineModel {
  align: LineAlign;
  durationMs: number;
  endMs: number;
  instrumental: boolean;
  nextStartMs: number;
  rtl: boolean;
  startMs: number;
  subtitle: string | null;
  tokens: LyricToken[];
}

export interface LyricsModel {
  lines: LyricLineModel[];
  shiftMs: number;
  timed: boolean;
}

export interface PlacedToken {
  baseline: number;
  token: LyricToken;
  width: number;
  x: number;
}

export interface PlacedText {
  baseline: number;
  text: string;
  x: number;
}

/** where one line's ink sits, laid out at the larger (active) size */
export interface LineContent {
  subtitle: PlacedText[];
  /** offset from the line top where the sung rows end */
  textBottom: number;
  /** offset from the line top where the sung rows start */
  textTop: number;
  tokens: PlacedToken[];
}

export interface LineLayout {
  /** the one layout of the line, at the larger (active) size; resting lines paint it scaled down and in resting ink */
  content: LineContent;
  /** height of the line slot on the scroll runway */
  height: number;
  line: LyricLineModel;
  top: number;
}

/** "r, g, b" channel triples the canvas paints lyric ink with */
export interface LyricsPalette {
  active: string;
  accent: string;
  idle: string;
}

export interface LyricsTypography {
  family: string;
  lineHeight: number;
  paddingX: number;
  paddingY: number;
  size: number;
  weight: number;
}
