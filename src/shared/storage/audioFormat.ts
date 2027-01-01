/**
 * Recognises files that start as a complete audio stream the <audio> element
 * can open on its own. Media segments (fragmented mp4), error pages and other
 * junk are rejected before anything is cached.
 */

function asciiRange(head: Uint8Array, from: number, to: number): string {
  return String.fromCharCode(...head.subarray(from, to));
}

/** mpeg audio frame sync: 11 sync bits with version/layer/bitrate/sample-rate not reserved. */
function startsWithMpegFrame(head: Uint8Array): boolean {
  if (head[0] !== 0xff || (head[1]! & 0xe0) !== 0xe0) return false;
  const versionBits = (head[1]! >> 3) & 0x03;
  const layerBits = (head[1]! >> 1) & 0x03;
  const bitrateBits = head[2]! >> 4;
  const sampleRateBits = (head[2]! >> 2) & 0x03;
  return versionBits !== 0x01 && layerBits !== 0x00 && bitrateBits !== 0x0f && sampleRateBits !== 0x03;
}

export function isStandaloneAudioFile(head: Uint8Array): boolean {
  if (head.length < 12) return false;
  if (head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3) return true; // webm/matroska
  if (asciiRange(head, 4, 8) === "ftyp") return true; // mp4/m4a init segment
  const magic = asciiRange(head, 0, 4);
  if (magic === "OggS" || magic === "fLaC" || magic === "RIFF") return true;
  if (asciiRange(head, 0, 3) === "ID3" || startsWithMpegFrame(head)) return true; // mp3
  return false;
}