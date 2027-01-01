import { normalizeTrackString, toPhoneticLatin } from "./phonetic";

/** Alias groups for well-known acts whose names differ across languages/scripts. */
const ALIAS_GROUPS: string[][] = [
  ["в цой","виктор цой","цой","кино"],
  ["горшок","михаил горшенев","князь","андрей князев","киш","король и шут"],
  ["лсп","lsp"],
  ["пошлая молли","poshlaya molly"],
  ["xxxmanera","хххманера"],
  ["og buda","ог буда"],
  ["scally milano","скалли милано"],
  ["uglystephan","аглистефан"],
  ["три дня дождя","three days of rain"],
  ["miyagi","мияги","эндшпиль","endspiel","andy panda","энди панда","hajime"],
  ["скриптонит","scriptonite","gruppa skryptonite"],
  ["pharaoh","фараон"],
  ["boulevard depo","бульвар депо"],
  ["saluki","салуки"],
  ["markul","маркул"],
  ["oxxxymiron","оксимирон"],
  ["noize mc","нойз мс"],
  ["валентин стрыкало","юрий каплан","стрыкало"],
  ["serebro","серебро"],
  ["tatu","t a t u","тату"],
  ["macan","макан"],
  ["kizaru","кизару"],
  ["big baby tape","биг бейби тейп","bbtape"],
  ["егор крид","egor kreed"],
  ["morgenshtern","моргенштерн"],
  ["mc doni","doni","дони"],
  ["не будите спящих","ne budite spyashchikh"],
  ["дискотека авария","diskoteka avariya"],
];

const aliasSets = ALIAS_GROUPS.map((names) => new Set(names));

function sharesAlias(left: string, right: string): boolean {
  return aliasSets.some((set) => set.has(left) && set.has(right));
}

function containment(left: string, right: string, minLength: number): boolean {
  return left.length >= minLength && right.length >= minLength && (left.includes(right) || right.includes(left));
}

const compact = (value: string) => value.replace(/\s+/g, "");

/** Artist identity across scripts: exact, compacted, known-alias, containment, then phonetic forms. */
export function artistsMatch(sourceArtist: string, candidateArtist: string): boolean {
  if (!sourceArtist || !candidateArtist) return false;
  const sourceClean = normalizeTrackString(sourceArtist);
  const candidateClean = normalizeTrackString(candidateArtist);
  if (sourceClean && sourceClean === candidateClean) return true;
  const sourceCompact = compact(sourceClean);
  const candidateCompact = compact(candidateClean);
  if (sourceCompact && sourceCompact === candidateCompact) return true;
  if (sharesAlias(sourceClean, candidateClean)) return true;
  if (containment(sourceCompact, candidateCompact, 3)) return true;
  const sourcePhonetic = toPhoneticLatin(sourceArtist);
  const candidatePhonetic = toPhoneticLatin(candidateArtist);
  if (sourcePhonetic && sourcePhonetic === candidatePhonetic) return true;
  return containment(sourcePhonetic, candidatePhonetic, 4);
}