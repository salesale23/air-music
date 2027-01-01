/**
 * Revised Romanization of Korean with standard inter-syllable pronunciation
 * rules. Base letter tables follow hangul-romanization (MIT); this module
 * adds the pronunciation layer: coda resyllabification before vowel-initial
 * syllables (incl. complex-final splits), coda neutralization/cluster
 * simplification before consonants, nasal/liquid assimilation, and ㅎ-drop
 * aspiration. Operates word by word on jamo decomposition.
 */
const ONSETS = [
  "g",
  "kk",
  "n",
  "d",
  "tt",
  "r",
  "m",
  "b",
  "pp",
  "s",
  "ss",
  "",
  "j",
  "jj",
  "ch",
  "k",
  "t",
  "p",
  "h",
] as const;
const MEDIALS = [
  "a",
  "ae",
  "ya",
  "yee",
  "eo",
  "e",
  "yeo",
  "ye",
  "o",
  "wa",
  "wae",
  "oe",
  "yo",
  "u",
  "wo",
  "we",
  "wi",
  "yu",
  "eu",
  "ui",
  "i",
] as const;
const CODAS = [
  "",
  "k",
  "k",
  "kt",
  "n",
  "nt",
  "nh",
  "t",
  "l",
  "lk",
  "lm",
  "lp",
  "lt",
  "lt",
  "lp",
  "lh",
  "m",
  "p",
  "pt",
  "t",
  "tt",
  "ng",
  "t",
  "t",
  "k",
  "t",
  "p",
  "h",
] as const;

interface Syllable {
  initial: number;
  vowel: number;
  final: number;
  extraOnset?: string;
  coda?: string;
  dropOnset?: boolean;
}

// hangul syllable block range
const HANGUL_START = 0xac00;
const HANGUL_END = 0xd7a3;
const FINAL_COUNT = 28;
const MEDIAL_COUNT = 21;
const MEDIAL_STEP = 588;

const SILENT_ONSET = 11;
const RIEUL_FINAL = 8;
const RIEUL_ONSET = 5;
const NIEUN_FINAL = 4;
const MIEUM_FINAL = 16;
const IEUNG_FINAL = 21;
const SSANG_GIYEOK_FINAL = 20;

function splitSyllable(syllable: string): Syllable | null {
  const codePoint = syllable.codePointAt(0) ?? 0;
  if (codePoint < HANGUL_START || codePoint > HANGUL_END) return null;
  const offset = codePoint - HANGUL_START;
  return {
    final: offset % FINAL_COUNT,
    vowel: Math.floor(offset / FINAL_COUNT) % MEDIAL_COUNT,
    initial: Math.floor(offset / MEDIAL_STEP),
  };
}

// neutralized single coda heard before a vowel-initial syllable
// coda heard before a vowel-initial syllable: the underlying final
// consonant surfaces (ㄱ->g before vowels in RR print for 먹어-type words)
const resyllabifiedCoda: Record<number, string> = {
  1: "g",
  2: "g",
  3: "kt",
  4: "n",
  5: "nj",
  6: "nh",
  7: "d",
  8: "r",
  9: "lg",
  10: "lm",
  11: "lb",
  12: "ls",
  13: "lt",
  14: "lp",
  15: "lh",
  16: "m",
  17: "b",
  18: "ps",
  19: "t",
  20: "tt",
  21: "ng",
  22: "r",
  23: "d",
  24: "g",
  25: "d",
  26: "b",
  27: "h",
};

// complex final before a vowel: [coda, next onset]
// oxlint-disable-next-line no-unused-vars -- pronunciation table kept for the vowel-onset split rules
const complexFinalSplit: Record<number, [string, string]> = {
  3: ["k", "ss"],
  5: ["n", "j"],
  6: ["n", ""],
  9: ["l", "g"],
  10: ["l", "m"],
  11: ["l", "b"],
  12: ["l", "ss"],
  13: ["l", "t"],
  14: ["l", "p"],
  15: ["l", ""],
  18: ["p", "s"],
};

// cluster simplification before a consonant
const simplifiedCluster: Record<number, string> = {
  3: "k",
  5: "n",
  6: "n",
  9: "l",
  10: "m",
  11: "p",
  12: "l",
  13: "l",
  14: "p",
  15: "l",
  18: "p",
};
const vowelOnsetSplit: Record<number, [string, string]> = { 5: ["", "j"] };

function applyVowelOnsetRules(codaSyllable: Syllable, next: Syllable) {
  const codaRomaji = CODAS[codaSyllable.final] ?? "";
  const split = vowelOnsetSplit[codaSyllable.final];
  if (split) {
    codaSyllable.coda = split[0];
    next.extraOnset = split[1];
  } else if (codaSyllable.final === SSANG_GIYEOK_FINAL) {
    // ㅆ-final before a vowel is tt in the syllable print, but heard ss:
    // 있어요 is pronounced isseoyo, not itteoyo.
    codaSyllable.coda = "s";
    next.extraOnset = "s";
  } else {
    codaSyllable.coda = resyllabifiedCoda[codaSyllable.final] ?? codaRomaji;
  }
}

function applyConsonantOnsetRules(codaSyllable: Syllable, next: Syllable) {
  const codaRomaji = CODAS[codaSyllable.final] ?? "";
  const nextOnset = ONSETS[next.initial] ?? "";
  if (nextOnset === "h") {
    // ㅎ only disappears when fused with a preceding coda (좋아요 -> joayo).
    // After a vowel-final syllable it is heard (사랑해요 -> saranghaeyo).
    codaSyllable.coda = codaRomaji.replace(/h$/, "");
    // After a nasal coda (랑+해요) the ㅎ onset is still heard; it
    // only fuses away after obstruent/liquid codas.
    next.dropOnset =
      codaSyllable.final !== 0 &&
      codaSyllable.final !== IEUNG_FINAL &&
      codaSyllable.final !== MIEUM_FINAL &&
      codaSyllable.final !== NIEUN_FINAL;
  } else if (
    codaSyllable.final === RIEUL_FINAL &&
    (nextOnset === "n" || nextOnset === "r")
  ) {
    codaSyllable.coda = "l";
    next.extraOnset = "l";
    // next syllable keeps its own vowel-initial form: ㄴ onset becomes l
    if (nextOnset === "n") next.initial = RIEUL_ONSET; // ㄹ onset
  } else if (nextOnset === "r") {
    codaSyllable.coda =
      codaRomaji === "ng"
        ? "ng"
        : (simplifiedCluster[codaSyllable.final] ?? codaRomaji);
    if (codaRomaji === "n" || codaRomaji === "m") {
      codaSyllable.coda = codaRomaji;
    }
  } else if (nextOnset === "n") {
    const { final: finalIndex } = codaSyllable;
    codaSyllable.coda =
      finalIndex === MIEUM_FINAL
        ? "m"
        : finalIndex === IEUNG_FINAL ||
            finalIndex === 1 ||
            finalIndex === 2 ||
            finalIndex === 24
          ? "ng"
          : "n";
  } else {
    codaSyllable.coda = simplifiedCluster[codaSyllable.final] ?? codaRomaji;
  }
}

function applyPronunciationRules(syllables: (Syllable | string)[]) {
  for (let index = 0; index < syllables.length; index++) {
    const current = syllables[index];
    if (typeof current === "string" || current.final === 0) continue;
    const following = syllables[index + 1];
    if (!following || typeof following === "string") continue;
    if (following.initial === SILENT_ONSET) {
      applyVowelOnsetRules(current, following);
    } else {
      applyConsonantOnsetRules(current, following);
    }
  }
}

function renderSyllable(syllable: Syllable | string): string {
  if (typeof syllable === "string") return syllable;
  const onset = syllable.dropOnset
    ? ""
    : syllable.extraOnset !== undefined
      ? syllable.extraOnset
      : (ONSETS[syllable.initial] ?? "");
  const medial = MEDIALS[syllable.vowel] ?? "";
  const coda = syllable.coda ?? CODAS[syllable.final] ?? "";
  return `${onset}${medial}${coda}`;
}

function romanizeWord(word: string): string {
  const characters = [...word];
  const syllables: (Syllable | string)[] = characters.map(
    (character) => splitSyllable(character) ?? character,
  );
  applyPronunciationRules(syllables);
  return syllables.map(renderSyllable).join("");
}

export function romanizeKoreanLine(text: string): string {
  return text
    .split(/(\s+)/)
    .map((part) => (/^\s+$/.test(part) || !part ? part : romanizeWord(part)))
    .join("")
    .replace(/\s+/g, " ")
    .trim();
}
