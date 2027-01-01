import type { LyricsStreamEvent } from "@/shared/contracts";

const BLOCK_SEPARATOR = "\n\n";

/** the JSON event of one server-sent block, or null when the block has no usable data */
function parseEventBlock(block: string): LyricsStreamEvent | null {
  const payload = block
    .split("\n")
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice(5).trim())
    .join("\n");
  if (!payload) return null;
  try {
    return JSON.parse(payload) as LyricsStreamEvent;
  } catch {
    return null;
  }
}

export async function* readLyricsEvents(
  body: ReadableStream<Uint8Array>,
): AsyncGenerator<LyricsStreamEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    let open = true;
    while (open) {
      const chunk = await reader.read();
      open = !chunk.done;
      buffer += open
        ? decoder.decode(chunk.value, { stream: true })
        : decoder.decode();
      for (;;) {
        const boundary = buffer.indexOf(BLOCK_SEPARATOR);
        if (boundary === -1) break;
        const block = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + BLOCK_SEPARATOR.length);
        const event = parseEventBlock(block);
        if (event) yield event;
      }
    }
  } finally {
    reader.releaseLock();
  }
}

export function instrumentalAnswer(body: unknown): LyricsStreamEvent {
  const flagged =
    typeof body === "object" &&
    body !== null &&
    "instrumental" in body &&
    body.instrumental === true;
  const answer: LyricsStreamEvent = {
    type: "done",
    cached: true,
    status: "not_found",
  };
  return flagged ? { ...answer, instrumental: true } : answer;
}
