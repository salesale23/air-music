import { it, expect, describe } from "vitest";
import { isStandaloneAudioFile as isAudio } from "./audioFormat";

const toCodes = (part: number[] | string) =>
  typeof part === "string" ? [...part].map((c) => c.charCodeAt(0)) : part;

const pad = Array(16).fill(0);

const buf = (...parts: Array<number[] | string>) =>
  new Uint8Array(parts.flatMap(toCodes).concat(pad));

const FTYP = "ftypiso5";
const STYP = "stypmsdh";
const OGG = "OggS";
const ID3 = "ID3";
const HTML = "<!DOCTYPE html>";

const SUITE = "isStandaloneAudioFile";
const T_COMPLETE = "accepts complete webm, mp4, ogg and mp3 files";
const T_REJECT = "rejects fragmented mp4 segments, html and short buffers";
const T_MPEG = "accepts real mpeg audio frame headers";
const T_FAKE = "rejects buffers that only look like an mpeg frame sync";

describe(SUITE, () => {
  it(T_COMPLETE, () => {
    expect(isAudio(buf([0x1a, 0x45, 0xdf, 0xa3]))).toBe(true);
    expect(isAudio(buf([0, 0, 0, 0x1c], FTYP))).toBe(true);
    expect(isAudio(buf(OGG))).toBe(true);
    expect(isAudio(buf(ID3))).toBe(true);
  });

  it(T_REJECT, () => {
    expect(isAudio(buf([0, 0, 0, 0x18], STYP))).toBe(false);
    expect(isAudio(buf(HTML))).toBe(false);
    expect(isAudio(new Uint8Array([0x1a, 0x45]))).toBe(false);
  });

  it(T_MPEG, () => {
    // mpeg-1 layer iii, 128 kbps, 44.1 khz
    expect(isAudio(buf([0xff, 0xfb, 0x90, 0x64]))).toBe(true);
    // mpeg-2 layer iii
    expect(isAudio(buf([0xff, 0xf3, 0x64, 0xc4]))).toBe(true);
  });

  it(T_FAKE, () => {
    // bad bitrate index
    expect(isAudio(buf([0xff, 0xff, 0xff, 0xff]))).toBe(false);
    // reserved version
    expect(isAudio(buf([0xff, 0xeb, 0x90, 0x64]))).toBe(false);
    // reserved layer
    expect(isAudio(buf([0xff, 0xf9, 0x90, 0x64]))).toBe(false);
    // reserved sample rate
    expect(isAudio(buf([0xff, 0xfb, 0x9c, 0x64]))).toBe(false);
    // no frame sync
    expect(isAudio(buf([0xff, 0x00, 0x90, 0x64]))).toBe(false);
  });
});
