const CYRILLIC_MAP = new Map<string, string>([
  ["а","a"],["б","b"],["в","v"],["г","g"],["д","d"],["е","e"],["ё","e"],["ж","zh"],["з","z"],["и","i"],["й","y"],["к","k"],["л","l"],["м","m"],["н","n"],["о","o"],["п","p"],["р","r"],["с","s"],["т","t"],["у","u"],["ф","f"],["х","h"],["ц","ts"],["ч","ch"],["ш","sh"],["щ","shch"],["ъ",""],["ы","y"],["ь",""],["э","e"],["ю","yu"],["я","ya"],["є","ye"],["і","i"],["ї","yi"],["ґ","g"],
]);
const PHONETIC_REWRITES: Array<[RegExp,string]> = [[/kh/g,"h"],[/[yj]/g,"i"],[/w/g,"v"],[/ph/g,"f"],[/oo/g,"u"],[/ee/g,"i"],[/z/g,"s"],[/e\b/g,""]];
const collapse = (v:string)=>v.trim().replace(/\s+/g," ");
export function toPhoneticLatin(value:string):string{
  let out = value.toLowerCase().replace(/ё/gi,"e");
  for(const [from,to] of CYRILLIC_MAP) out = out.replaceAll(from,to);
  for(const [re,repl] of PHONETIC_REWRITES) out = out.replace(re,repl);
  return collapse(out.replace(/[^a-z0-9\s]/g," "));
}
export function normalizeWords(value:string):string{
  return collapse(value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu," "));
}
export function normalizeTrackString(value:string):string{
  return normalizeWords(value.replace(/ё/gi,"е").replace(/\.(?:mp3|wav|flac|m4a|aac|ogg)\b/gi,""));
}
