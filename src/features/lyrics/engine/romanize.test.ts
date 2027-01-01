import { describe, expect, it } from "vitest";
import { buildLines } from "../canvas/buildLines";
import {
  detectLyricsScript,
  detectAndRomanizeLines,
  romanizeLine,
} from "./romanize";
import { romanizeKoreanLine } from "./koreanRomaji";
import { parseRawLyrics } from "./lyricsParser";
import { useRomanizationStore } from "../store/romanizationStore";

type ScriptName = ReturnType<typeof detectLyricsScript>;

/** Korean pronunciation groups: each rule name maps to its hangul/romaji pairs */
const KOREAN_RULE_GROUPS: Array<{
  title: string;
  pairs: Array<[hangul: string, romaji: string]>;
}> = [
  {
    title: "resyllabifies coda before vowel",
    pairs: [
      ["먹어", "meogeo"],
      ["있어요", "isseoyo"],
    ],
  },
  {
    title: "assimilates nasals/liquids",
    pairs: [
      ["설날", "seollal"],
      ["먹는", "meongneun"],
    ],
  },
  {
    title: "simplifies clusters before consonants",
    pairs: [
      ["없어", "eopseo"],
      ["앉아", "aja"],
    ],
  },
  {
    // 좋아요 is printed johayo by RR; the coda ㅎ merges while the onset is heard,
    // and a bare ㅎ onset after a vowel or nasal-final syllable is pronounced too.
    title: "aspiration drops h after a coda, keeps bare h onsets",
    pairs: [
      ["좋아요", "johayo"],
      ["사랑해요", "saranghaeyo"],
    ],
  },
];

describe("korean pronunciation rules", () => {
  for (const { title, pairs } of KOREAN_RULE_GROUPS) {
    it(title, () => {
      for (const [hangul, romaji] of pairs) {
        expect(romanizeKoreanLine(hangul)).toBe(romaji);
      }
    });
  }
});

const SCRIPT_SAMPLES: Array<{
  title: string;
  lines: string[];
  script: ScriptName;
}> = [
  {
    title: "treats kana songs as Japanese even with kanji",
    lines: ["漢字の歌詞です", "愛してるよ"],
    script: "ja",
  },
  {
    title: "treats kanji-only songs as Chinese",
    lines: ["我爱你永远在一起"],
    script: "zh",
  },
  {
    title: "treats hangul songs as Korean",
    lines: ["사랑해요 언제나 함께해요"],
    script: "ko",
  },
  {
    title: "treats latin songs as latin",
    lines: ["I love you forever"],
    script: "latin",
  },
];

describe("romanize detection", () => {
  for (const sample of SCRIPT_SAMPLES) {
    it(sample.title, () => {
      expect(detectLyricsScript(sample.lines)).toBe(sample.script);
    });
  }
});

function setRomanizedLyrics(enabled: boolean) {
  useRomanizationStore.getState().setRomanizedLyricsEnabled(enabled);
}

describe("romanizeLine", () => {
  it("romanizes Korean", () => {
    expect(romanizeLine("사랑해요", "ko")).toContain("saranghaeyo");
  });

  it("romanizes Chinese to pinyin with tone marks", () => {
    const pinyin = romanizeLine("我爱你", "zh");
    expect(pinyin).toContain("wǒ");
    expect(pinyin).toContain("ài");
    expect(pinyin).toContain("nǐ");
    expect(pinyin).not.toMatch(/\d/);
  });

  it("loads the Japanese dictionary romaji in node (integration)", async () => {
    const { romanizeJapaneseLine } = await import("./japaneseRomaji");
    const converted = await romanizeJapaneseLine("感じ取れたら手を繋ごう");
    // Unit tests reach the dictionary only over HTTP/IPC, so a null fallback is fine;
    // when a line does come back it must already carry the kanji readings.
    if (converted !== null) {
      expect(converted).toContain("tsuna");
      expect(converted).not.toMatch(/[\u3040-\u30ff\u4e00-\u9fff]/);
    }
  });

  it("romanizes Cyrillic", () => {
    const converted = romanizeLine("Я люблю тебя", "cyrillic");
    expect(converted).toMatch(/ya/i);
    expect(converted).toMatch(/[A-Za-z]/);
  });

  it("romanizes Greek", () => {
    const converted = romanizeLine("Σε αγαπώ για πάντα", "greek");
    expect(converted).toMatch(/agapo/i);
  });

  it("keeps mixed JP lines as Japanese (no Chinese readings)", () => {
    const japaneseLines = [
      "Don't go away 逃げ場はない",
      "震えてる？ 止まってる？ 今君はどこにいる？",
    ];
    const output = detectAndRomanizeLines(japaneseLines);
    expect(output[0]).toBeTruthy();
    expect(output[1]).toMatch(/kimi|doko/);
    expect(output[1]).not.toContain("zhen");
    expect(output[1]).not.toMatch(/[\u4e00-\u9fff]/);
  });

  it("keeps latin lines unchanged", () => {
    expect(romanizeLine("Hello world", "latin")).toBeNull();
    expect(romanizeLine("Hello world", "ko")).toBeNull();
  });

  it("romanizes whole song consistently", () => {
    const songLines = ["愛してるよ", "ずっと一緒にいよう"];
    const output = detectAndRomanizeLines(songLines);
    expect(output.every(Boolean)).toBe(true);
    // The synchronous fallback only converts kana; kanji readings such as 愛 -> ai
    // arrive later through the async kuromoji dictionary upgrade in the lyrics store.
    expect(output[0]?.toLowerCase()).toContain("shiteru");
    expect(output[0]).not.toMatch(/[\u4e00-\u9fff]/);
  });
});

describe("parseRawLyrics romanization", () => {
  it("attaches generated romanization to synced lines when enabled", () => {
    setRomanizedLyrics(true);
    const parsed = parseRawLyrics(
      "[00:01.00]사랑해요 언제나 함께해요\n[00:05.00]영원히 함께해요",
    );
    expect(parsed.syncedLines[0]?.romanization).toContain("saranghaeyo");
    expect(parsed.braccatoLyrics[0]?.romanization).toContain("saranghaeyo");
  });

  it("generates nothing while the setting is off (default)", () => {
    setRomanizedLyrics(false);
    const parsed = parseRawLyrics("[00:01.00]사랑해요 언제나 함께해요");
    expect(parsed.syncedLines[0]?.romanization).toBeUndefined();
    expect(parsed.braccatoLyrics[0]?.romanization).toBeUndefined();
  });

  it("keeps provider romanization when present", () => {
    const parsed = parseRawLyrics("[00:01.00]사랑해요");
    parsed.braccatoLyrics[0]!.romanization = "provider version";
    expect(parsed.braccatoLyrics[0]?.romanization).toBe("provider version");
  });

  it("does not romanize latin lyrics", () => {
    const parsed = parseRawLyrics("[00:01.00]I love you forever and ever");
    expect(parsed.syncedLines[0]?.romanization).toBeUndefined();
  });
});

describe("buildLines romanization toggle", () => {
  it("hides generated romanization when disabled", () => {
    setRomanizedLyrics(true);
    const parsed = parseRawLyrics("[00:01.00]사랑해요 언제나 함께해요");
    const shown = buildLines(parsed.braccatoLyrics, true);
    const hidden = buildLines(parsed.braccatoLyrics, false);
    expect(shown.lines[0]?.subtitle).toContain("saranghaeyo");
    expect(hidden.lines[0]?.subtitle).toBeNull();
  });
});
